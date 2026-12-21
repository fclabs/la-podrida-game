// All Spanish UI copy (plan P-9), with the exact texts of spec 09. Components and tests import
// from here. Functions take the values of a template.
export const COPY = {
  // New game (FR-900, FR-903, FR-904)
  nameLabel: 'Tu nombre',
  aiCountLabel: 'Rivales',
  startGame: 'Empezar partida',
  createFailed: 'No se pudo crear la partida. Probá de nuevo.',
  createInvalid: 'Revisá los datos de la partida.',
  continueGame: 'Continuar partida',

  // Loading the game page (FR-905, FR-907, FR-908)
  noAccess: 'No tenés acceso a esta partida.',
  newGame: 'Nueva partida',
  accessInvalid: 'Tu acceso a esta partida ya no es válido.',
  gameGone: 'La partida ya no existe.',
  gameUnsupported: 'La partida no se puede continuar con esta versión del juego.',
  loadFailed: 'No se pudo cargar la partida.',
  retry: 'Reintentar',

  // Copy the spec gives no text for (Iteration 4, D-017): minimal Spanish labels.
  title: 'La Podrida',
  loading: 'Cargando…',
  dealerMarker: 'Repartidor',
  dealerInitial: 'R',
  turnMarker: 'Turno',
  seatCards: 'Cartas',
  seatBid: 'Pedido',
  seatTricks: 'Bazas',
  trumpLabel: 'Triunfo',
  noTrump: 'Sin triunfo',
  /** Label of the draw pile shown beside the trump card. */
  deckCount: (n: number): string => `Mazo: ${n}`,
  currentTrickLabel: 'Baza actual',
  yourHandLabel: 'Tu mano',
  leaderAriaSuffix: ', va ganando',
  playAria: (name: string, card: string): string => `${name}: ${card}`,
  seatIndicator: (tricksWon: number, bid: number | null): string =>
    `${tricksWon} / ${bid === null ? '—' : bid}`,
  seatAria: (
    name: string,
    bid: number | null,
    tricksWon: number,
    cards: number,
    flags: string[],
  ): string =>
    [
      name,
      `Pedido: ${bid === null ? '—' : bid}`,
      `Bazas: ${tricksWon}`,
      `Cartas: ${cards}`,
      ...flags,
    ].join(', '),
  seatFallback: (seat: number): string => `Asiento ${seat + 1}`,

  // Moves (FR-917, FR-918)
  moveFailed: 'No se pudo enviar la jugada.',
  moveConflict: 'La partida avanzó; se actualizó la mesa.',
  moveIllegal: 'Esa jugada ya no es válida.',
  moveUnexpected: 'Error inesperado.',

  // Animation (FR-921, FR-923)
  handCompleted: (handIndex: number): string => `Fin de la mano ${handIndex + 1}`,

  // Table (FR-925)
  noBid: '—',
  trumpInDealerHand: 'En mano del repartidor',
  /** `bid` is the tricks asked so far (grows during bidding); `cards` the tricks in the hand. */
  handLine: (handIndex: number, handCount: number, bid: number, cards: number): string =>
    `Mano ${handIndex + 1} de ${handCount} · Basas ${bid}/${cards}`,

  // Bidding table
  handShort: (handIndex: number, handCount: number): string =>
    `Mano ${handIndex + 1} de ${handCount}`,
  tricksLabel: 'Basas',

  // Bid bar (FR-1320)
  bidPrompt: 'Tu pedido',
  bidForbidden: (n: string): string =>
    `Prohibido pedir ${n}: las apuestas no pueden sumar las bazas de la mano.`,
  bidUnavailable: (n: string): string => `No disponible: ${n}.`,
  bidForbiddenAria: (n: string): string => `${n}, prohibido`,

  // Theme (FR-1353)
  themeLabel: 'Tema',
  themeLight: 'Claro',
  themeDark: 'Oscuro',
  themeSystem: 'Sistema',

  // Score sheet (FR-927, FR-928)
  scoreSheet: 'Planilla',
  close: 'Cerrar',

  // Rules dialog and new-game branding (FR-1340, FR-1341, FR-1342; spec 13 section 6.3)
  tagline: 'El juego de cartas donde cada baza cuenta.',
  rulesButton: 'Cómo se juega',
  rulesTitle: 'Cómo se juega',
  nameHelper: 'Escribí tu nombre para empezar.',
  rulesParagraphs: [
    'Se reparten cartas y se da vuelta una: su palo es el triunfo. Las manos suben de 1 carta hasta el máximo, hay una mano más con el máximo y luego bajan hasta 1: tres manos con el máximo de cartas, que se juegan sin triunfo.',
    'Cada jugador pide cuántas bazas cree que va a ganar, empezando por el de al lado del repartidor. El repartidor pide último.',
    'El repartidor no puede pedir un número que haga que los pedidos sumen exactamente las bazas de la mano: así siempre alguien se pasa. Ese número aparece tachado.',
    'Hay que seguir el palo; si no tenés, jugás la carta que quieras, triunfo o no. Gana la baza el triunfo más alto o, si no hay triunfo, la carta más alta del palo.',
    'Cumplir exactamente tu pedido suma puntos; la Planilla muestra cada mano.',
  ],
  liveStatus: {
    'on-track': 'En camino',
    'made-so-far': 'Cumplida',
    busted: 'Pasada',
  },
  // Copy the spec gives no text for (Iteration 6, D-025): score-sheet headings, game-over title.
  handNumber: '#',
  points: 'Puntos',
  total: 'Total',
  scoreDetail: 'Mostrar detalle',
  scorePlayer: 'Jugador',
  gameOverTitle: 'Fin de la partida',

  // Statistics (button at game over, /stats page)
  stats: 'Estadísticas',
  statsTitle: 'Estadísticas',
  statsBack: 'Volver',
  statsLoadFailed: 'No se pudieron cargar las estadísticas.',
  statsEmpty: 'Todavía no hay partidas terminadas.',
  statsYou: 'Vos',
  statsPlayers: 'Jugadores',
  statsAis: 'Rivales de la máquina',
  statsTotalGames: 'Partidas',
  statsTotalHands: 'Manos',
  statsTotalTricks: 'Bazas jugadas',
  statsTotalMadeRate: 'Manos cumplidas',
  statsGames: 'Partidas jugadas',
  statsWins: 'Victorias',
  statsWinRate: '% de victorias',
  statsAvgPlace: 'Puesto promedio',
  statsAvgScore: 'Puntos por partida',
  statsBestScore: 'Mejor partida',
  statsWorstScore: 'Peor partida',
  statsHandsMade: 'Manos cumplidas',
  statsHandsMissed: 'Manos falladas',
  statsMadeRate: '% de manos cumplidas',
  statsTricksWon: 'Bazas ganadas',
  statsTricksBid: 'Bazas pedidas',
  statsTricksMissed: 'Bazas de diferencia en fallos',
  statsAvgMiss: 'Error promedio al fallar',
  statsOverMisses: 'Fallos por de más',
  statsUnderMisses: 'Fallos por de menos',
  statsAvgBid: 'Pedido promedio',
  statsTricksVsBid: 'Bazas de más por mano',
  statsZeroBids: 'Manos pedidas en 0',
  statsZeroMade: 'Ceros cumplidos',
  statsBestHand: 'Mejor mano',
  statsMadeStreak: 'Racha de cumplidas',
  statsMissStreak: 'Racha de fallos',
  statsByBid: 'Cumplidas según lo pedido',
  statsByBidHands: (made: number, hands: number): string => `${made} de ${hands}`,
} as const;
