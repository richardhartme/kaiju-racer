// Seven-row arcade lettering. Each byte describes one scanline of a glyph.
const glyphs = {
  A: '1c3663637f6363',
  B: '7e63637e63637e',
  C: '3e63606060633e',
  D: '7c66636363667c',
  E: '7f60607c60607f',
  F: '7f60607c606060',
  G: '3e63606763633f',
  H: '6363637f636363',
  I: '7e18181818187e',
  J: '1f06060666663c',
  K: '63666c786c6663',
  L: '6060606060607f',
  M: '63777f6b636363',
  N: '63737b7f6f6763',
  O: '3e63636363633e',
  P: '7e63637e606060',
  Q: '3e6363636b663d',
  R: '7e63637e6c6663',
  S: '3f60603e03037e',
  T: '7e181818181818',
  U: '6363636363633e',
  V: '63636363361c08',
  W: '6363636b7f7763',
  X: '6363361c366363',
  Y: '6666663c181818',
  Z: '7f03060c18307f',
  0: '3e63676b73633e',
  1: '1838181818187e',
  2: '3e63030e38607f',
  3: '7e03031e03037e',
  4: '0e1e3666667f06',
  5: '7f60607e03037e',
  6: '1e30607e63633e',
  7: '7f6303060c1818',
  8: '3e63633e63633e',
  9: '3e63633f03063c',
  '/': '0303060c183060',
  '.': '00000000006060',
  ':': '00606000606000',
  '!': '60606060600060',
  '-': '0000007c000000',
  '+': '0018187e181800',
  ' ': '00000000000000',
}

function letters(str) {
  let path = '',
    width = 0
  for (const char of str) {
    const rows = glyphs[char] || glyphs[' ']
    let advance = 3
    for (let y = 0; y < 7; y++) {
      const row = parseInt(rows.slice(y * 2, y * 2 + 2), 16)
      for (let x = 0; x < 7; x++) {
        if (row & (64 >> x)) {
          let n = 1
          while (row & (64 >> (x + n))) n++
          path += 'M' + (width + x) + ' ' + y + 'h' + n + 'v1h-' + n + 'z'
          advance = Math.max(advance, x + n)
          x += n - 1
        }
      }
    }
    width += advance + 1
  }
  const label = document.createElement('span')
  label.className = 'pixel'
  label.innerHTML =
    '<span class="sr">' +
    str +
    '</span><svg aria-hidden="true" viewBox="0 0 ' +
    (width - 1) +
    ' 7" fill="currentColor"><path d="' +
    path +
    '"/></svg>'
  return label
}

function drawLogo(canvas) {
  const ctx = canvas.getContext('2d')
  const ink = '#100e2e'
  // Rectangular strokes with cut corners, in a 22-pixel cap height.
  const shapes = {
    K: [
      [0, 0, 6, 22],
      [5, 8, 4, 6],
    ],
    A: [
      [0, 4, 6, 18],
      [13, 4, 6, 18],
      [2, 2, 15, 3],
      [4, 0, 11, 4],
      [5, 10, 9, 5],
    ],
    I: [[0, 0, 6, 22]],
    J: [
      [11, 0, 6, 19],
      [0, 12, 6, 7],
      [2, 17, 13, 4],
      [4, 20, 9, 2],
    ],
    U: [
      [0, 0, 6, 19],
      [13, 0, 6, 19],
      [2, 17, 15, 4],
      [4, 20, 11, 2],
    ],
    R: [
      [0, 0, 6, 22],
      [5, 0, 11, 5],
      [15, 2, 3, 10],
      [12, 4, 6, 7],
      [5, 9, 11, 5],
    ],
    C: [
      [0, 3, 6, 16],
      [2, 1, 14, 4],
      [4, 0, 10, 1],
      [12, 3, 6, 5],
      [2, 17, 14, 4],
      [4, 21, 10, 1],
      [12, 14, 6, 5],
    ],
    E: [
      [0, 0, 6, 22],
      [5, 0, 12, 5],
      [5, 9, 10, 4],
      [5, 17, 12, 5],
    ],
  }
  for (let y = 0; y < 10; y++) {
    shapes.K.push([12 - Math.floor(y * 0.7), y, 7, 1], [12 - Math.floor(y * 0.7), 21 - y, 7, 1])
    shapes.R.push([12 - Math.floor(y * 0.6), 21 - y, 7, 1])
  }
  const pixels = []
  let left = 0
  for (const letter of 'KAIJU RACER') {
    if (letter === ' ') {
      left += 6
      continue
    }
    const strokes = shapes[letter]
    for (const [x, y, w, h] of strokes) {
      for (let j = y; j < y + h; j++) {
        pixels.push([x + left + Math.floor((21 - j) / 4), j, w])
      }
    }
    left += 2 + Math.max(...strokes.map(([x, y, w]) => x + w))
  }
  canvas.width = left + 63
  canvas.height = 36
  ctx.translate(30, 4)
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  // Tapered speed stripes on either side.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = side < 0 ? -24 + i * 3 : left - 5 - i
      const w = 34 - i * 4
      rect(x - 1, 4 + i * 6, w + 2, 6, ink)
      rect(x, 5 + i * 6, w, 3, ['#fff7ae', '#ffae24', '#ff4934'][i])
      rect(x, 5 + i * 6, w, 1, ['#fff', '#ffe345', '#ff9632'][i])
    }
  }
  for (const [radius, dy, color] of [
    [3, 5, ink],
    [3, 0, ink],
    [2, 3, '#52154b'],
    [1, 3, '#cc2547'],
    [1, 1, ink],
  ]) {
    for (const [x, y, w] of pixels) rect(x - radius, y + dy - radius, w + 2 * radius, radius * 2 + 1, color)
  }
  for (const [x, y, w] of pixels) {
    const cool = ['#fff', '#fff', '#fff', '#e6faff', '#c3eaff', '#96d3ff', '#80bbff', '#69a3ff', '#5987f4']
    const hot = [
      '#ffffb2',
      '#ffef59',
      '#ffe831',
      '#ffd126',
      '#ffb31a',
      '#ff9621',
      '#ff7826',
      '#ff622e',
      '#fd4030',
    ]
    const shade = [0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 5, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8][y]
    rect(x, y, w, 1, (x < left / 2 - 6 ? cool : hot)[shade])
  }
  for (const [x, y] of [
    [12, 0],
    [left - 17, 20],
  ]) {
    rect(x - 3, y, 7, 1, 'white')
    rect(x, y - 3, 1, 7, 'white')
    rect(x - 1, y - 1, 3, 3, 'white')
  }
}
