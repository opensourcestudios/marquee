// What the store's decorations are made from: your own films, games and records. Nothing here ships with a picture of its own.
export const yours = { films: [], games: [] };
export const filmPoster = i => yours.films.length ? '/img/poster/' + yours.films[i % yours.films.length] : null;
export const boxArt = i => yours.games.length ? '/img/game/' + yours.games[i % yours.games.length] : null;
