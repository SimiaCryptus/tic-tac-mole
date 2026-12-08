export default {
  project: 'Tic-Tac-Mole',

  output: {
    css: 'tokens.css',
    manifest: 'themes.js',
    prefix: 'color-',
    format: 'oklch',
    scope: ':root',
    switchMode: ['attribute', 'class'],
    defaultTheme: 'mainMenu',
    fallback: false,
  },

  pcad: `space oklab
units none deg
gamut srgb

var canvasL  = 0.22  locked
var canvasC  = 0.05  locked
var canvasH  = 266   locked
var brandL   = 0.78  locked
var brandC   = 0.15  locked
var brandH   = 250   locked
var stepL    = 0.06  locked
var textL    = 0.94  locked
var mutedL   = 0.78  locked
var borderL  = 0.66  locked
var focalL   = 0.93  locked
var accentC  = 0.15  locked
var slotC    = 0.15  locked

# orientation references (not exported)
point readingGray at oklch(88% 0.02 255)   orientation
point dangerRef   at oklch(78% 0.16 25)    orientation
point warningRef  at oklch(80% 0.14 78)    orientation
point successRef  at oklch(80% 0.15 148)   orientation

# primary tokens (derived so perceptual contrast + gamut hold along transitions)
point canvas      at oklch(22% 0.05 266)   derived
point brand       at oklch(78% 0.15 250)   derived

# derived UI tokens (14 Core UI Tokens)
point surface1    at oklch(28% 0.05 276)   derived
point surface2    at oklch(34% 0.05 286)   derived
point text        at oklch(94% 0.02 255)   derived
point textMuted   at oklch(78% 0.02 255)   derived
point border      at oklch(66% 0.11 250)   derived
point brandHover  at oklch(84% 0.12 250)   derived
point link        at oklch(78% 0.15 250)   derived
point accent      at oklch(78% 0.15 65)    derived
point onAccent    at oklch(22% 0.05 266)   derived
point success     at oklch(78% 0.15 148)   derived
point warning     at oklch(78% 0.14 78)    derived
point danger      at oklch(78% 0.16 25)    derived

# derived game spectrum tokens
point playerX     at oklch(93% 0.10 250)   derived
point aiO         at oklch(93% 0.09 65)    derived
point slot1       at oklch(78% 0.15 280)   derived
point slot2       at oklch(78% 0.15 340)   derived
point slot3       at oklch(78% 0.15 40)    derived
point slot4       at oklch(78% 0.15 100)   derived
point slot5       at oklch(78% 0.15 160)   derived
point slot6       at oklch(78% 0.15 220)   derived
point clock       at oklch(78% 0.15 25)    derived
point mole        at oklch(78% 0.15 115)   derived

# anchor targets
L canvas = canvasL weight 0.6
C canvas = canvasC weight 6
H canvas = canvasH weight 5
L brand  = brandL  weight 0.6
C brand  = brandC  weight 4
H brand  = brandH  weight 5

# strict sRGB gamut enforcement on all exported tokens
gamut canvas      <= 0 weight 30
gamut brand       <= 0 weight 30
gamut surface1    <= 0 weight 30
gamut surface2    <= 0 weight 30
gamut text        <= 0 weight 30
gamut textMuted   <= 0 weight 30
gamut border      <= 0 weight 30
gamut brandHover  <= 0 weight 30
gamut link        <= 0 weight 30
gamut accent      <= 0 weight 30
gamut onAccent    <= 0 weight 30
gamut success     <= 0 weight 30
gamut warning     <= 0 weight 30
gamut danger      <= 0 weight 30
gamut playerX     <= 0 weight 30
gamut aiO         <= 0 weight 30
gamut slot1       <= 0 weight 30
gamut slot2       <= 0 weight 30
gamut slot3       <= 0 weight 30
gamut slot4       <= 0 weight 30
gamut slot5       <= 0 weight 30
gamut slot6       <= 0 weight 30
gamut clock       <= 0 weight 30
gamut mole        <= 0 weight 30

# chromatic surface ramp
dL canvas surface1   = stepL weight 2.5
dL surface1 surface2 = stepL weight 2.5
distance canvas surface1   >= 0.05 weight 5
distance surface1 surface2 >= 0.05 weight 5
dH canvas surface1   = 10 weight 0.6
dH surface1 surface2 = 10 weight 0.6
lock C canvas surface1 surface2 weight 1.2

# reading family
lock H readingGray text textMuted
lock C readingGray text textMuted weight 1.5
L text = textL weight 0.3
L textMuted = mutedL weight 0.3
contrast text canvas        >= 7   weight 5
contrast text surface1      >= 5.5 weight 4
contrast text surface2      >= 4.5 weight 4
contrast textMuted canvas   >= 4.5 weight 4
contrast textMuted surface1 >= 4   weight 3
contrast textMuted surface2 >= 3.5 weight 3

# colorful borders aligned to brand hue
lock H brand border weight 1.5
C border = 0.11 weight 1.5
L border = borderL weight 0.3
contrast border canvas >= 3 weight 3

# brand, brandHover, link, accent, onAccent
contrast brand canvas >= 4.5 weight 4
lock H brand brandHover
dL brand brandHover = stepL weight 1.5
C brandHover = 0.12 weight 1.5
contrast brandHover canvas >= 4.5 weight 4

lock H brand link
lock L brand link weight 0.5
lock C brand link weight 0.5
contrast link canvas   >= 4.5 weight 4
contrast link surface1 >= 4   weight 3

dH brand accent = 175
lock L brand accent weight 0.5
C accent = accentC weight 2
contrast accent canvas >= 4.5 weight 4

lock H canvas onAccent weight 1
lock C canvas onAccent weight 1
L onAccent = canvasL weight 1.5
contrast onAccent accent >= 4.5 weight 4
contrast onAccent brand  >= 4.5 weight 4

# focal entities (vivid player X and AI O marks)
lock H brand playerX
L playerX = focalL weight 0.3
C playerX = 0.10 weight 1.5
contrast playerX canvas >= 7 weight 5

lock H accent aiO
L aiO = focalL weight 0.3
C aiO = 0.09 weight 1.5
contrast aiO canvas >= 7 weight 5

# board chord (6-color hexagonal harmonic spectrum distributed every 60° around brand)
dH brand slot1 = 30
dH brand slot2 = 90
dH brand slot3 = 150
dH brand slot4 = -150
dH brand slot5 = -90
dH brand slot6 = -30
lock L brand slot1 weight 0.5
lock L brand slot2 weight 0.5
lock L brand slot3 weight 0.5
lock L brand slot4 weight 0.5
lock L brand slot5 weight 0.5
lock L brand slot6 weight 0.5
C slot1 = slotC weight 2
C slot2 = slotC weight 2
C slot3 = slotC weight 2
C slot4 = slotC weight 2
C slot5 = slotC weight 2
C slot6 = slotC weight 2
contrast slot1 canvas >= 4.5 weight 4
contrast slot2 canvas >= 4.5 weight 4
contrast slot3 canvas >= 4.5 weight 4
contrast slot4 canvas >= 4.5 weight 4
contrast slot5 canvas >= 4.5 weight 4
contrast slot6 canvas >= 4.5 weight 4

# rule indicators (speed-chess clock & mole beacon)
dH brand clock = 135
dH brand mole  = -135
lock L brand clock weight 0.5
lock L brand mole  weight 0.5
C clock = slotC weight 2
C mole  = slotC weight 2
contrast clock canvas >= 4.5 weight 4
contrast mole  canvas >= 4.5 weight 4

# semantic status
lock H dangerRef danger
lock L brand danger weight 0.5
C danger = 0.16 weight 2
contrast danger canvas >= 4.5 weight 4

lock H warningRef warning
lock L brand warning weight 0.5
C warning = 0.14 weight 2
contrast warning canvas >= 4.5 weight 4

lock H successRef success
lock L brand success weight 0.5
C success = 0.15 weight 2
contrast success canvas >= 4.5 weight 4

# ---- 8 Canonical Core themes + 3 Tier C signature themes ---------------

theme mainMenu {
  var canvasL = 0.22
  var canvasC = 0.05
  var canvasH = 266
  var brandL  = 0.78
  var brandC  = 0.15
  var brandH  = 250
  canvas      at oklch(22% 0.05 266)
  brand       at oklch(78% 0.15 250)
  readingGray at oklch(88% 0.02 255)
  surface1    at oklch(28% 0.05 276)
  surface2    at oklch(34% 0.05 286)
  text        at oklch(94% 0.02 255)
  textMuted   at oklch(78% 0.02 255)
  border      at oklch(66% 0.11 250)
  brandHover  at oklch(84% 0.12 250)
  link        at oklch(78% 0.15 250)
  accent      at oklch(78% 0.15 65)
  onAccent    at oklch(22% 0.05 266)
  playerX     at oklch(93% 0.10 250)
  aiO         at oklch(93% 0.09 65)
  slot1       at oklch(78% 0.15 280)
  slot2       at oklch(78% 0.15 340)
  slot3       at oklch(78% 0.15 40)
  slot4       at oklch(78% 0.15 100)
  slot5       at oklch(78% 0.15 160)
  slot6       at oklch(78% 0.15 220)
  clock       at oklch(78% 0.15 25)
  mole        at oklch(78% 0.15 115)
}

theme newGame {
  var canvasL = 0.94
  var canvasC = 0.025
  var canvasH = 250
  var brandL  = 0.44
  var brandC  = 0.17
  var brandH  = 252
  var stepL   = -0.055
  var textL   = 0.20
  var mutedL  = 0.40
  var borderL = 0.50
  var focalL  = 0.22
  canvas      at oklch(94% 0.025 250)
  brand       at oklch(44% 0.17 252)
  readingGray at oklch(26% 0.025 255)
  dangerRef   at oklch(44% 0.16 25)
  warningRef  at oklch(44% 0.14 70)
  successRef  at oklch(44% 0.14 148)
  surface1    at oklch(88.5% 0.025 260)
  surface2    at oklch(83% 0.025 270)
  text        at oklch(20% 0.025 255)
  textMuted   at oklch(40% 0.025 255)
  border      at oklch(50% 0.11 252)
  brandHover  at oklch(38.5% 0.12 252)
  link        at oklch(44% 0.17 252)
  accent      at oklch(44% 0.14 67)
  onAccent    at oklch(94% 0.025 250)
  playerX     at oklch(22% 0.10 252)
  aiO         at oklch(22% 0.09 67)
  slot1       at oklch(44% 0.15 282)
  slot2       at oklch(44% 0.15 342)
  slot3       at oklch(44% 0.14 42)
  slot4       at oklch(44% 0.14 102)
  slot5       at oklch(44% 0.14 162)
  slot6       at oklch(44% 0.14 222)
  clock       at oklch(44% 0.14 27)
  mole        at oklch(44% 0.14 117)
  danger      at oklch(44% 0.16 25)
  warning     at oklch(44% 0.14 70)
  success     at oklch(44% 0.14 148)
}

theme hardcoreMode {
  var canvasL = 0.18
  var canvasC = 0.07
  var canvasH = 265
  var brandL  = 0.86
  var brandC  = 0.17
  var brandH  = 100
  var textL   = 0.97
  var mutedL  = 0.84
  var borderL = 0.72
  var focalL  = 0.95
  canvas      at oklch(18% 0.07 265)
  brand       at oklch(86% 0.17 100)
  readingGray at oklch(96% 0.025 230)
  surface1    at oklch(24% 0.07 275)
  surface2    at oklch(30% 0.07 285)
  text        at oklch(97% 0.025 230)
  textMuted   at oklch(84% 0.025 230)
  border      at oklch(72% 0.12 100)
  brandHover  at oklch(92% 0.12 100)
  link        at oklch(86% 0.17 100)
  accent      at oklch(86% 0.16 275)
  onAccent    at oklch(18% 0.07 265)
  playerX     at oklch(95% 0.10 100)
  aiO         at oklch(95% 0.09 275)
  slot1       at oklch(86% 0.15 130)
  slot2       at oklch(86% 0.15 190)
  slot3       at oklch(86% 0.15 250)
  slot4       at oklch(86% 0.15 310)
  slot5       at oklch(86% 0.15 10)
  slot6       at oklch(86% 0.15 70)
  clock       at oklch(86% 0.15 235)
  mole        at oklch(86% 0.15 325)
}

theme synthwave {
  var canvasL = 0.27
  var canvasC = 0.13
  var canvasH = 305
  var brandL  = 0.80
  var brandC  = 0.17
  var brandH  = 340
  canvas      at oklch(27% 0.13 305)
  brand       at oklch(80% 0.17 340)
  readingGray at oklch(86% 0.04 315)
  surface1    at oklch(33% 0.13 315)
  surface2    at oklch(39% 0.13 325)
  text        at oklch(94% 0.04 315)
  textMuted   at oklch(80% 0.04 315)
  border      at oklch(68% 0.11 340)
  brandHover  at oklch(86% 0.12 340)
  link        at oklch(80% 0.17 340)
  accent      at oklch(80% 0.16 155)
  onAccent    at oklch(27% 0.13 305)
  playerX     at oklch(93% 0.10 340)
  aiO         at oklch(93% 0.09 155)
  slot1       at oklch(80% 0.15 10)
  slot2       at oklch(80% 0.15 70)
  slot3       at oklch(80% 0.15 130)
  slot4       at oklch(80% 0.15 190)
  slot5       at oklch(80% 0.15 250)
  slot6       at oklch(80% 0.15 310)
  clock       at oklch(80% 0.15 115)
  mole        at oklch(80% 0.15 205)
}

theme hydroZone {
  var canvasL = 0.28
  var canvasC = 0.135
  var canvasH = 262
  var brandL  = 0.82
  var brandC  = 0.16
  var brandH  = 78
  canvas      at oklch(28% 0.135 262)
  brand       at oklch(82% 0.16 78)
  readingGray at oklch(88% 0.04 220)
  surface1    at oklch(34% 0.135 272)
  surface2    at oklch(40% 0.135 282)
  text        at oklch(95% 0.04 220)
  textMuted   at oklch(82% 0.04 220)
  border      at oklch(70% 0.11 78)
  brandHover  at oklch(88% 0.12 78)
  link        at oklch(82% 0.16 78)
  accent      at oklch(82% 0.15 253)
  onAccent    at oklch(28% 0.135 262)
  playerX     at oklch(93% 0.10 78)
  aiO         at oklch(93% 0.09 253)
  slot1       at oklch(82% 0.15 108)
  slot2       at oklch(82% 0.15 168)
  slot3       at oklch(82% 0.15 228)
  slot4       at oklch(82% 0.15 288)
  slot5       at oklch(82% 0.15 348)
  slot6       at oklch(82% 0.15 48)
  clock       at oklch(82% 0.15 213)
  mole        at oklch(82% 0.15 303)
}

theme jungleBiome {
  var canvasL = 0.27
  var canvasC = 0.075
  var canvasH = 165
  var brandL  = 0.82
  var brandC  = 0.16
  var brandH  = 128
  canvas      at oklch(27% 0.075 165)
  brand       at oklch(82% 0.16 128)
  readingGray at oklch(88% 0.04 145)
  surface1    at oklch(33% 0.075 175)
  surface2    at oklch(39% 0.075 185)
  text        at oklch(95% 0.04 145)
  textMuted   at oklch(82% 0.04 145)
  border      at oklch(70% 0.11 128)
  brandHover  at oklch(88% 0.12 128)
  link        at oklch(82% 0.16 128)
  accent      at oklch(82% 0.15 303)
  onAccent    at oklch(27% 0.075 165)
  playerX     at oklch(93% 0.10 128)
  aiO         at oklch(93% 0.09 303)
  slot1       at oklch(82% 0.15 158)
  slot2       at oklch(82% 0.15 218)
  slot3       at oklch(82% 0.15 278)
  slot4       at oklch(82% 0.15 338)
  slot5       at oklch(82% 0.15 38)
  slot6       at oklch(82% 0.15 98)
  clock       at oklch(82% 0.15 263)
  mole        at oklch(82% 0.15 353)
}

theme questLog {
  var canvasL = 0.87
  var canvasC = 0.11
  var canvasH = 76
  var brandL  = 0.42
  var brandC  = 0.17
  var brandH  = 264
  var stepL   = -0.055
  var textL   = 0.20
  var mutedL  = 0.36
  var borderL = 0.46
  var focalL  = 0.22
  canvas      at oklch(87% 0.11 76)
  brand       at oklch(42% 0.17 264)
  readingGray at oklch(26% 0.05 268)
  dangerRef   at oklch(42% 0.16 25)
  warningRef  at oklch(42% 0.14 70)
  successRef  at oklch(42% 0.14 148)
  surface1    at oklch(81.5% 0.11 86)
  surface2    at oklch(76% 0.11 96)
  text        at oklch(20% 0.05 268)
  textMuted   at oklch(36% 0.05 268)
  border      at oklch(46% 0.12 264)
  brandHover  at oklch(36.5% 0.12 264)
  link        at oklch(42% 0.17 264)
  accent      at oklch(42% 0.14 79)
  onAccent    at oklch(87% 0.11 76)
  playerX     at oklch(22% 0.11 264)
  aiO         at oklch(22% 0.09 79)
  slot1       at oklch(42% 0.15 294)
  slot2       at oklch(42% 0.15 354)
  slot3       at oklch(42% 0.14 54)
  slot4       at oklch(42% 0.14 114)
  slot5       at oklch(42% 0.14 174)
  slot6       at oklch(42% 0.14 234)
  clock       at oklch(42% 0.14 39)
  mole        at oklch(42% 0.14 129)
  danger      at oklch(42% 0.16 25)
  warning     at oklch(42% 0.14 70)
  success     at oklch(42% 0.14 148)
}

theme powerUp {
  var canvasL = 0.88
  var canvasC = 0.12
  var canvasH = 132
  var brandL  = 0.42
  var brandC  = 0.17
  var brandH  = 330
  var stepL   = -0.055
  var textL   = 0.20
  var mutedL  = 0.36
  var borderL = 0.46
  var focalL  = 0.22
  canvas      at oklch(88% 0.12 132)
  brand       at oklch(42% 0.17 330)
  readingGray at oklch(26% 0.05 322)
  dangerRef   at oklch(42% 0.16 25)
  warningRef  at oklch(42% 0.14 70)
  successRef  at oklch(42% 0.14 148)
  surface1    at oklch(82.5% 0.12 142)
  surface2    at oklch(77% 0.12 152)
  text        at oklch(20% 0.05 322)
  textMuted   at oklch(36% 0.05 322)
  border      at oklch(46% 0.12 330)
  brandHover  at oklch(36.5% 0.12 330)
  link        at oklch(42% 0.17 330)
  accent      at oklch(42% 0.14 145)
  onAccent    at oklch(88% 0.12 132)
  playerX     at oklch(22% 0.11 330)
  aiO         at oklch(22% 0.09 145)
  slot1       at oklch(42% 0.15 0)
  slot2       at oklch(42% 0.14 60)
  slot3       at oklch(42% 0.14 120)
  slot4       at oklch(42% 0.14 180)
  slot5       at oklch(42% 0.15 240)
  slot6       at oklch(42% 0.15 300)
  clock       at oklch(42% 0.14 105)
  mole        at oklch(42% 0.14 195)
  danger      at oklch(42% 0.16 25)
  warning     at oklch(42% 0.14 70)
  success     at oklch(42% 0.14 148)
}

# ---- Tier C game-specific signature themes -----------------------------

theme rosewood {
  var canvasL = 0.26
  var canvasC = 0.105
  var canvasH = 18
  var brandL  = 0.81
  var brandC  = 0.16
  var brandH  = 34
  canvas      at oklch(26% 0.105 18)
  brand       at oklch(81% 0.16 34)
  readingGray at oklch(88% 0.04 42)
  surface1    at oklch(32% 0.105 28)
  surface2    at oklch(38% 0.105 38)
  text        at oklch(95% 0.04 42)
  textMuted   at oklch(82% 0.04 42)
  border      at oklch(70% 0.11 34)
  brandHover  at oklch(87% 0.12 34)
  link        at oklch(81% 0.16 34)
  accent      at oklch(81% 0.15 209)
  onAccent    at oklch(26% 0.105 18)
  playerX     at oklch(93% 0.10 34)
  aiO         at oklch(93% 0.09 209)
  slot1       at oklch(81% 0.15 64)
  slot2       at oklch(81% 0.15 124)
  slot3       at oklch(81% 0.15 184)
  slot4       at oklch(81% 0.15 244)
  slot5       at oklch(81% 0.15 304)
  slot6       at oklch(81% 0.15 4)
  clock       at oklch(81% 0.15 169)
  mole        at oklch(81% 0.15 259)
}

theme amberCrt {
  var canvasL = 0.26
  var canvasC = 0.072
  var canvasH = 58
  var brandL  = 0.83
  var brandC  = 0.16
  var brandH  = 86
  canvas      at oklch(26% 0.072 58)
  brand       at oklch(83% 0.16 86)
  readingGray at oklch(88% 0.045 82)
  surface1    at oklch(32% 0.072 68)
  surface2    at oklch(38% 0.072 78)
  text        at oklch(95% 0.045 82)
  textMuted   at oklch(82% 0.045 82)
  border      at oklch(70% 0.11 86)
  brandHover  at oklch(89% 0.12 86)
  link        at oklch(83% 0.16 86)
  accent      at oklch(83% 0.15 261)
  onAccent    at oklch(26% 0.072 58)
  playerX     at oklch(93% 0.10 86)
  aiO         at oklch(93% 0.09 261)
  slot1       at oklch(83% 0.15 116)
  slot2       at oklch(83% 0.15 176)
  slot3       at oklch(83% 0.15 236)
  slot4       at oklch(83% 0.15 296)
  slot5       at oklch(83% 0.15 356)
  slot6       at oklch(83% 0.15 56)
  clock       at oklch(83% 0.15 221)
  mole        at oklch(83% 0.15 311)
}

theme solstice {
  var canvasL = 0.28
  var canvasC = 0.078
  var canvasH = 212
  var brandL  = 0.81
  var brandC  = 0.16
  var brandH  = 48
  canvas      at oklch(28% 0.078 212)
  brand       at oklch(81% 0.16 48)
  readingGray at oklch(88% 0.04 195)
  surface1    at oklch(34% 0.078 222)
  surface2    at oklch(40% 0.078 232)
  text        at oklch(95% 0.04 195)
  textMuted   at oklch(82% 0.04 195)
  border      at oklch(70% 0.11 48)
  brandHover  at oklch(87% 0.12 48)
  link        at oklch(81% 0.16 48)
  accent      at oklch(81% 0.15 223)
  onAccent    at oklch(28% 0.078 212)
  playerX     at oklch(93% 0.10 48)
  aiO         at oklch(93% 0.09 223)
  slot1       at oklch(81% 0.15 78)
  slot2       at oklch(81% 0.15 138)
  slot3       at oklch(81% 0.15 198)
  slot4       at oklch(81% 0.15 258)
  slot5       at oklch(81% 0.15 318)
  slot6       at oklch(81% 0.15 18)
  clock       at oklch(81% 0.15 183)
  mole        at oklch(81% 0.15 273)
}

solver gauss-newton iterations 200 tolerance 1e-6`,

  preview: {
    html: `<h2>Tic-Tac-Mole</h2>
<p>Dynamic OKLab palette solved by ThemeCAD.</p>
<div class="card"><span class="chip s1"></span><span class="chip s2"></span><span class="chip s3"></span><span class="chip s4"></span><span class="chip s5"></span><span class="chip s6"></span></div>`,
    css: `body { margin: 0; padding: 20px; background: var(--color-canvas); color: var(--color-text); font: 14px/1.5 system-ui, sans-serif; }
.card { background: var(--color-surface-1); border: 1px solid var(--color-border); padding: 12px; border-radius: 8px; display: flex; gap: 8px; }
.chip { width: 32px; height: 18px; border-radius: 4px; display: inline-block; }
.s1 { background: var(--color-slot-1); } .s2 { background: var(--color-slot-2); } .s3 { background: var(--color-slot-3); } .s4 { background: var(--color-slot-4); } .s5 { background: var(--color-slot-5); } .s6 { background: var(--color-slot-6); }`,
  },
};
