db = db.getSiblingDB("spotify");

const INDEX_GENRE_POPULARITY = "genre_popularity_danceability";
const INDEX_WORK_MUSIC = "explicit_instrumentalness_speechiness";

// Drops an index by name only if it exists, so the script can be re-run
function dropIndexIfExists(name) {
  if (db.tracks.getIndexes().some((i) => i.name === name)) {
    db.tracks.dropIndex(name);
  }
}

// Reduces an explain("executionStats") output to the fields that matter
function summarize(explainResult) {
  const winning = explainResult.queryPlanner.winningPlan;
  // With the slot-based engine (SBE) the classic plan sits under "queryPlan"
  const root = winning.queryPlan ?? winning;

  const stages = [];
  let indexName = null;
  (function walk(node) {
    if (!node) return;
    stages.push(node.stage);
    if (node.indexName) indexName = node.indexName;
    if (node.inputStage) walk(node.inputStage);
    if (node.inputStages) node.inputStages.forEach(walk);
  })(root);

  const stats = explainResult.executionStats;
  return {
    stages: stages.join(" -> "),
    indexName: indexName,
    nReturned: stats.nReturned,
    totalKeysExamined: stats.totalKeysExamined,
    totalDocsExamined: stats.totalDocsExamined,
    executionTimeMillis: stats.executionTimeMillis
  };
}


// ======================================================
// Task 1: Query analysis and indexing
// ======================================================
print("\n=== Task 1: before the index ===");

dropIndexIfExists(INDEX_GENRE_POPULARITY);

const popQuery = () =>
  db.tracks
    .find({ track_genre: "pop", "audio_features.danceability": { $gte: 0.7 } })
    .sort({ popularity: -1 });

printjson(summarize(popQuery().explain("executionStats")));

// Field order follows the ESR rule (Equality, Sort, Range):
//   track_genre   - equality match
//   popularity    - sort key, stored in the sort direction (-1) of the query
//   danceability  - range filter, evaluated on index keys before fetching documents
db.tracks.createIndex(
  { track_genre: 1, popularity: -1, "audio_features.danceability": 1 },
  { name: INDEX_GENRE_POPULARITY }
);

print("\n=== Task 1: after the index ===");
printjson(summarize(popQuery().explain("executionStats")));


// ======================================================
// Task 2: Compound index for background-music search
// Equality field (explicit) goes first, then the range fields.
// instrumentalness is placed before speechiness because
// "> 0.5" is the more selective condition of the two.
// ======================================================
print("\n=== Task 2: before the index ===");

dropIndexIfExists(INDEX_WORK_MUSIC);

const workQuery = () =>
  db.tracks.find({
    explicit: false,
    "audio_features.instrumentalness": { $gt: 0.5 },
    "audio_features.speechiness": { $lt: 0.1 }
  });

printjson(summarize(workQuery().explain("executionStats")));

db.tracks.createIndex(
  {
    explicit: 1,
    "audio_features.instrumentalness": 1,
    "audio_features.speechiness": 1
  },
  { name: INDEX_WORK_MUSIC }
);

print("\n=== Task 2: after the index ===");
printjson(summarize(workQuery().explain("executionStats")));