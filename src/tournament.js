import { NATIONS, getNationById } from './teams.js';

const GROUP_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const KNOCKOUT_LABELS = ['Octavos de Final', 'Cuartos de Final', 'Semifinal', 'FINAL'];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeStanding(nationId) {
  return {
    id: nationId,
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    setsWon: 0,
    setsLost: 0,
    pts: 0
  };
}

export class Tournament {
  constructor(playerNationId, pointsPerSet = 21) {
    this.playerNationId = playerNationId;
    this.pointsPerSet = pointsPerSet;
    this.stage = 'groups'; // 'groups' | 'knockout' | 'champion' | 'eliminated'
    this.groupRound = 0; // 0, 1, 2 (3 matches)
    this.knockoutRound = 0; // 0: R16, 1: QF, 2: SF, 3: Final

    // Put player in Group A, shuffle remaining 31 nations
    const others = shuffle(NATIONS.filter((n) => n.id !== playerNationId));
    const ordered = [getNationById(playerNationId), ...others];

    this.groups = GROUP_NAMES.map((name, gIdx) => {
      const slice = ordered.slice(gIdx * 4, gIdx * 4 + 4);
      const ids = slice.map((n) => n.id);
      // Round-robin 3 rounds for 4 teams:
      // R0: (0v1, 2v3), R1: (0v2, 1v3), R2: (0v3, 1v2)
      const fixtures = [
        [[ids[0], ids[1]], [ids[2], ids[3]]],
        [[ids[0], ids[2]], [ids[1], ids[3]]],
        [[ids[0], ids[3]], [ids[1], ids[2]]]
      ];
      return {
        name,
        teams: slice.map((n) => makeStanding(n.id)),
        fixtures
      };
    });

    this.bracket = []; // Array of rounds, each round = array of { a, b, winner, scoreText }
  }

  getPlayerGroup() {
    return this.groups[0];
  }

  getSortedStandings(group) {
    return [...group.teams].sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      const diffA = a.setsWon - a.setsLost;
      const diffB = b.setsWon - b.setsLost;
      if (diffB !== diffA) return diffB - diffA;
      return b.setsWon - a.setsWon;
    });
  }

  getNextPlayerMatch() {
    if (this.stage === 'groups') {
      const pair = this.groups[0].fixtures[this.groupRound][0]; // Player is always index 0 in Group A
      const oppId = pair[0] === this.playerNationId ? pair[1] : pair[0];
      return {
        label: `Fase de Grupos • Fecha ${this.groupRound + 1}/3`,
        opponent: getNationById(oppId),
        allowDraw: true, // Group stage plays 2 sets (2-0 = 3 pts, 1-1 = 1 pt, 0-2 = 0 pts)
        maxSets: 2
      };
    }

    if (this.stage === 'knockout') {
      const roundMatches = this.bracket[this.knockoutRound];
      const match = roundMatches.find(
        (m) => m.a === this.playerNationId || m.b === this.playerNationId
      );
      if (!match) return null;
      const oppId = match.a === this.playerNationId ? match.b : match.a;
      return {
        label: KNOCKOUT_LABELS[this.knockoutRound],
        opponent: getNationById(oppId),
        allowDraw: false, // Best of 3 sets!
        maxSets: 3
      };
    }
    return null;
  }

  _recordGroupResult(group, idA, idB, setsA, setsB) {
    const tA = group.teams.find((t) => t.id === idA);
    const tB = group.teams.find((t) => t.id === idB);
    tA.played += 1;
    tB.played += 1;
    tA.setsWon += setsA;
    tA.setsLost += setsB;
    tB.setsWon += setsB;
    tB.setsLost += setsA;

    if (setsA > setsB) {
      tA.wins += 1;
      tA.pts += 3;
      tB.losses += 1;
    } else if (setsB > setsA) {
      tB.wins += 1;
      tB.pts += 3;
      tA.losses += 1;
    } else {
      tA.draws += 1;
      tB.draws += 1;
      tA.pts += 1;
      tB.pts += 1;
    }
  }

  _simulateMatch(idA, idB, allowDraw) {
    const nA = getNationById(idA);
    const nB = getNationById(idB);
    const probA = 0.5 + (nA.rating - nB.rating) * 0.015;
    if (allowDraw) {
      let sA = 0;
      let sB = 0;
      if (Math.random() < probA) sA++; else sB++;
      if (Math.random() < probA) sA++; else sB++;
      return { setsA: sA, setsB: sB };
    }
    let sA = 0;
    let sB = 0;
    while (sA < 2 && sB < 2) {
      if (Math.random() < probA) sA++; else sB++;
    }
    return { setsA: sA, setsB: sB };
  }

  submitPlayerMatchResult(playerSets, oppSets) {
    if (this.stage === 'groups') {
      // Record player's match in Group A
      const pair = this.groups[0].fixtures[this.groupRound][0];
      const oppId = pair[0] === this.playerNationId ? pair[1] : pair[0];
      this._recordGroupResult(this.groups[0], this.playerNationId, oppId, playerSets, oppSets);

      // Simulate remaining matches in this round across all 8 groups
      this.groups.forEach((g, gIdx) => {
        const roundFixtures = g.fixtures[this.groupRound];
        roundFixtures.forEach(([a, b], fIdx) => {
          if (gIdx === 0 && fIdx === 0) return;
          const res = this._simulateMatch(a, b, true);
          this._recordGroupResult(g, a, b, res.setsA, res.setsB);
        });
      });

      this.groupRound += 1;
      if (this.groupRound >= 3) {
        this._buildKnockoutFromGroups();
      }
      return;
    }

    if (this.stage === 'knockout') {
      const roundMatches = this.bracket[this.knockoutRound];
      const pMatch = roundMatches.find(
        (m) => m.a === this.playerNationId || m.b === this.playerNationId
      );
      const oppId = pMatch.a === this.playerNationId ? pMatch.b : pMatch.a;
      const playerWon = playerSets > oppSets;
      pMatch.winner = playerWon ? this.playerNationId : oppId;
      pMatch.scoreText = pMatch.a === this.playerNationId
        ? `${playerSets}-${oppSets}`
        : `${oppSets}-${playerSets}`;

      // Simulate other matches in this knockout round
      roundMatches.forEach((m) => {
        if (m === pMatch) return;
        const res = this._simulateMatch(m.a, m.b, false);
        m.winner = res.setsA > res.setsB ? m.a : m.b;
        m.scoreText = `${res.setsA}-${res.setsB}`;
      });

      if (!playerWon) {
        this.stage = 'eliminated';
        return;
      }

      if (this.knockoutRound === 3) {
        this.stage = 'champion';
        return;
      }

      // Advance to next knockout round
      const nextRound = [];
      for (let i = 0; i < roundMatches.length; i += 2) {
        nextRound.push({
          a: roundMatches[i].winner,
          b: roundMatches[i + 1].winner,
          winner: null,
          scoreText: ''
        });
      }
      this.bracket.push(nextRound);
      this.knockoutRound += 1;
    }
  }

  _buildKnockoutFromGroups() {
    const qualifiers = this.groups.map((g) => {
      const sorted = this.getSortedStandings(g);
      return [sorted[0].id, sorted[1].id];
    });

    const playerQualified = qualifiers[0].includes(this.playerNationId);
    if (!playerQualified) {
      this.stage = 'eliminated';
      return;
    }

    // Cross groups: A1 vs B2, C1 vs D2, E1 vs F2, G1 vs H2, B1 vs A2, D1 vs C2, F1 vs E2, H1 vs G2
    const r16 = [
      { a: qualifiers[0][0], b: qualifiers[1][1], winner: null, scoreText: '' },
      { a: qualifiers[2][0], b: qualifiers[3][1], winner: null, scoreText: '' },
      { a: qualifiers[4][0], b: qualifiers[5][1], winner: null, scoreText: '' },
      { a: qualifiers[6][0], b: qualifiers[7][1], winner: null, scoreText: '' },
      { a: qualifiers[1][0], b: qualifiers[0][1], winner: null, scoreText: '' },
      { a: qualifiers[3][0], b: qualifiers[2][1], winner: null, scoreText: '' },
      { a: qualifiers[5][0], b: qualifiers[4][1], winner: null, scoreText: '' },
      { a: qualifiers[7][0], b: qualifiers[6][1], winner: null, scoreText: '' }
    ];

    this.bracket = [r16];
    this.knockoutRound = 0;
    this.stage = 'knockout';
  }
}
