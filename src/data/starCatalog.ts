export interface CatalogStar {
  id: string;
  name: string;
  constellation: string;
  raHours: number;
  decDeg: number;
  magnitude: number;
  color: string;
  description: string;
}

// Verified J2000 equatorial coordinates for bright navigational stars & key constellation vertices
export const BRIGHT_STARS: CatalogStar[] = [
  { id: 'sirius', name: 'Sirius', constellation: 'Canis Major', raHours: 6.7525, decDeg: -16.7161, magnitude: -1.46, color: '#cfe4ff', description: 'Brightest star in Earth’s night sky, a binary A-type star 8.6 light-years away.' },
  { id: 'canopus', name: 'Canopus', constellation: 'Carina', raHours: 6.3992, decDeg: -52.6957, magnitude: -0.74, color: '#fff3d6', description: 'Second brightest star in the sky, a luminous F-type supergiant in the southern hemisphere.' },
  { id: 'arcturus', name: 'Arcturus', constellation: 'Boötes', raHours: 14.261, decDeg: 19.1824, magnitude: -0.05, color: '#ffd0a1', description: 'Bright orange giant dominating northern spring and summer skies.' },
  { id: 'vega', name: 'Vega', constellation: 'Lyra', raHours: 18.6156, decDeg: 38.7837, magnitude: 0.03, color: '#dcebff', description: 'Blue-white star in the Summer Triangle, 25 light-years away.' },
  { id: 'capella', name: 'Capella', constellation: 'Auriga', raHours: 5.2782, decDeg: 45.998, magnitude: 0.08, color: '#ffeab0', description: 'Multiple star system featuring two golden giant stars.' },
  { id: 'rigel', name: 'Rigel', constellation: 'Orion', raHours: 5.2423, decDeg: -8.2016, magnitude: 0.13, color: '#c8deff', description: 'Blue supergiant marking the southwestern corner of Orion.' },
  { id: 'procyon', name: 'Procyon', constellation: 'Canis Minor', raHours: 7.655, decDeg: 5.225, magnitude: 0.34, color: '#fff5e3', description: 'Bright nearby star forming the Winter Triangle with Sirius and Betelgeuse.' },
  { id: 'betelgeuse', name: 'Betelgeuse', constellation: 'Orion', raHours: 5.9195, decDeg: 7.4071, magnitude: 0.5, color: '#ffaa75', description: 'Red supergiant marking Orion’s eastern shoulder; a semiregular variable star.' },
  { id: 'altair', name: 'Altair', constellation: 'Aquila', raHours: 19.8464, decDeg: 8.8683, magnitude: 0.76, color: '#eef4ff', description: 'Rapidly rotating white star in the Summer Triangle, 16.7 light-years away.' },
  { id: 'aldebaran', name: 'Aldebaran', constellation: 'Taurus', raHours: 4.5987, decDeg: 16.5093, magnitude: 0.86, color: '#ffb882', description: 'Orange giant appearing near the Hyades star cluster in Taurus.' },
  { id: 'spica', name: 'Spica', constellation: 'Virgo', raHours: 13.4199, decDeg: -11.1613, magnitude: 0.97, color: '#c8e0ff', description: 'Close binary blue giant lying near the ecliptic in Virgo.' },
  { id: 'antares', name: 'Antares', constellation: 'Scorpius', raHours: 16.4901, decDeg: -26.432, magnitude: 0.96, color: '#ff9666', description: 'Massive red supergiant at the heart of Scorpius.' },
  { id: 'pollux', name: 'Pollux', constellation: 'Gemini', raHours: 7.7553, decDeg: 28.0262, magnitude: 1.14, color: '#ffd3a8', description: 'Orange giant and brightest star in Gemini, host to a confirmed exoplanet.' },
  { id: 'fomalhaut', name: 'Fomalhaut', constellation: 'Piscis Austrinus', raHours: 22.9608, decDeg: -29.6222, magnitude: 1.16, color: '#e6f0ff', description: 'Young white star surrounded by a prominent debris disk.' },
  { id: 'deneb', name: 'Deneb', constellation: 'Cygnus', raHours: 20.6905, decDeg: 45.2803, magnitude: 1.25, color: '#e8f1ff', description: 'Extraordinarily luminous blue-white supergiant marking the tail of Cygnus.' },
  { id: 'regulus', name: 'Regulus', constellation: 'Leo', raHours: 10.1395, decDeg: 11.9672, magnitude: 1.35, color: '#d4e5ff', description: 'Brightest star in Leo, positioned almost directly on the ecliptic plane.' },
  { id: 'castor', name: 'Castor', constellation: 'Gemini', raHours: 7.5767, decDeg: 31.8883, magnitude: 1.58, color: '#e8f0ff', description: 'Sextuple star system forming the northern twin of Gemini.' },
  { id: 'bellatrix', name: 'Bellatrix', constellation: 'Orion', raHours: 5.4189, decDeg: 6.3497, magnitude: 1.64, color: '#d1e4ff', description: 'Blue giant marking Orion’s western shoulder.' },
  { id: 'alnilam', name: 'Alnilam', constellation: 'Orion', raHours: 5.6036, decDeg: -1.2019, magnitude: 1.69, color: '#cfe4ff', description: 'Central supergiant of Orion’s Belt.' },
  { id: 'mintaka', name: 'Mintaka', constellation: 'Orion', raHours: 5.5334, decDeg: -0.2991, magnitude: 2.23, color: '#cfe4ff', description: 'Westernmost star of Orion’s Belt, lying close to the celestial equator.' },
  { id: 'alnitak', name: 'Alnitak', constellation: 'Orion', raHours: 5.6793, decDeg: -1.9426, magnitude: 1.77, color: '#cfe4ff', description: 'Easternmost star of Orion’s Belt, adjacent to the Flame and Horsehead Nebulae.' },
  { id: 'saiph', name: 'Saiph', constellation: 'Orion', raHours: 5.7959, decDeg: -9.6696, magnitude: 2.09, color: '#d4e5ff', description: 'Southeastern corner star of Orion.' },
  { id: 'polaris', name: 'Polaris', constellation: 'Ursa Minor', raHours: 2.5303, decDeg: 89.2641, magnitude: 1.98, color: '#fff3d8', description: 'Yellow supergiant located within a degree of the north celestial pole.' },
  { id: 'dubhe', name: 'Dubhe', constellation: 'Ursa Major', raHours: 11.0621, decDeg: 61.751, magnitude: 1.79, color: '#ffdda8', description: 'Pointer star in the Big Dipper bowl aimed toward Polaris.' },
  { id: 'merak', name: 'Merak', constellation: 'Ursa Major', raHours: 11.0307, decDeg: 56.3824, magnitude: 2.37, color: '#edf4ff', description: 'Lower pointer star of the Big Dipper bowl.' },
  { id: 'phecda', name: 'Phecda', constellation: 'Ursa Major', raHours: 11.8972, decDeg: 53.6948, magnitude: 2.44, color: '#edf4ff', description: 'Bottom-left star of the Big Dipper asterism.' },
  { id: 'megrez', name: 'Megrez', constellation: 'Ursa Major', raHours: 12.257, decDeg: 57.0326, magnitude: 3.31, color: '#edf4ff', description: 'Star connecting the bowl and handle of the Big Dipper.' },
  { id: 'alioth', name: 'Alioth', constellation: 'Ursa Major', raHours: 12.9005, decDeg: 55.9598, magnitude: 1.77, color: '#edf4ff', description: 'Brightest star in Ursa Major, first in the Big Dipper handle.' },
  { id: 'mizar', name: 'Mizar', constellation: 'Ursa Major', raHours: 13.3988, decDeg: 54.9254, magnitude: 2.27, color: '#edf4ff', description: 'Famous visual double star with Alcor in the Big Dipper handle.' },
  { id: 'alkaid', name: 'Alkaid', constellation: 'Ursa Major', raHours: 13.7923, decDeg: 49.3133, magnitude: 1.86, color: '#cfe4ff', description: 'Outer tip of the Big Dipper handle.' },
  { id: 'schedar', name: 'Schedar', constellation: 'Cassiopeia', raHours: 0.6751, decDeg: 56.5373, magnitude: 2.23, color: '#ffd3a0', description: 'Orange giant in Cassiopeia’s characteristic W-shaped asterism.' },
  { id: 'caph', name: 'Caph', constellation: 'Cassiopeia', raHours: 0.1529, decDeg: 59.1498, magnitude: 2.27, color: '#fff4df', description: 'Variable star at the western edge of Cassiopeia.' },
  { id: 'gamma_cas', name: 'Gamma Cas', constellation: 'Cassiopeia', raHours: 0.9451, decDeg: 60.7167, magnitude: 2.47, color: '#cfe4ff', description: 'Central star of Cassiopeia’s W-shape.' },
  { id: 'ruchbah', name: 'Ruchbah', constellation: 'Cassiopeia', raHours: 1.4303, decDeg: 60.2353, magnitude: 2.68, color: '#edf4ff', description: 'Eclipsing binary star in Cassiopeia.' },
  { id: 'segin', name: 'Segin', constellation: 'Cassiopeia', raHours: 1.9066, decDeg: 63.6701, magnitude: 3.38, color: '#d4e5ff', description: 'Easternmost main star of Cassiopeia.' },
  { id: 'acrux', name: 'Acrux', constellation: 'Crux', raHours: 12.4433, decDeg: -63.0991, magnitude: 0.76, color: '#c8deff', description: 'Brightest star in the Southern Cross.' },
  { id: 'mimosa', name: 'Mimosa', constellation: 'Crux', raHours: 12.7953, decDeg: -59.6888, magnitude: 1.25, color: '#c8deff', description: 'Second brightest star of the Southern Cross.' },
  { id: 'gacrux', name: 'Gacrux', constellation: 'Crux', raHours: 12.5194, decDeg: -57.1132, magnitude: 1.63, color: '#ffb882', description: 'Red giant at the top of the Southern Cross.' },
  { id: 'sadr', name: 'Sadr', constellation: 'Cygnus', raHours: 20.3705, decDeg: 40.2567, magnitude: 2.2, color: '#fff3d6', description: 'Central cross star of Cygnus immersed in Milky Way emission nebulae.' },
  { id: 'albireo', name: 'Albireo', constellation: 'Cygnus', raHours: 19.512, decDeg: 27.9597, magnitude: 3.08, color: '#ffd9a8', description: 'Famous gold-and-blue optical double star marking the swan’s beak.' },
];

export const CONSTELLATION_LINES: Array<{ name: string; segments: Array<[string, string]> }> = [
  {
    name: 'Orion',
    segments: [
      ['betelgeuse', 'bellatrix'],
      ['betelgeuse', 'alnitak'],
      ['bellatrix', 'mintaka'],
      ['mintaka', 'alnilam'],
      ['alnilam', 'alnitak'],
      ['alnitak', 'saiph'],
      ['mintaka', 'rigel'],
      ['rigel', 'saiph'],
    ],
  },
  {
    name: 'Ursa Major',
    segments: [
      ['dubhe', 'merak'],
      ['merak', 'phecda'],
      ['phecda', 'megrez'],
      ['megrez', 'dubhe'],
      ['megrez', 'alioth'],
      ['alioth', 'mizar'],
      ['mizar', 'alkaid'],
    ],
  },
  {
    name: 'Cassiopeia',
    segments: [
      ['caph', 'schedar'],
      ['schedar', 'gamma_cas'],
      ['gamma_cas', 'ruchbah'],
      ['ruchbah', 'segin'],
    ],
  },
  {
    name: 'Cygnus',
    segments: [
      ['deneb', 'sadr'],
      ['sadr', 'albireo'],
    ],
  },
  {
    name: 'Gemini',
    segments: [['castor', 'pollux']],
  },
  {
    name: 'Crux',
    segments: [
      ['acrux', 'gacrux'],
    ],
  },
];
