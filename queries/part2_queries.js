db = db.getSiblingDB("spotify");

// Preview limit
const PREVIEW_LIMIT = 10;


// ======================================================
// Task 1: Party tracks
// danceability > 0.7, energy > 0.7, duration 3-5 minutes
// ======================================================
print("\n=== Task 1: Party tracks ===");

const partyFilter = {
  "audio_features.danceability": { $gt: 0.7 },
  "audio_features.energy": { $gt: 0.7 },
  duration_ms: { $gte: 180000, $lte: 300000 }
};

print("Total: " + db.tracks.countDocuments(partyFilter));
printjson(
  db.tracks
    .find(partyFilter, {
      _id: 0,
      track_name: 1,
      artists: 1,
      track_genre: 1,
      duration_ms: 1,
      "audio_features.danceability": 1,
      "audio_features.energy": 1
    })
    .limit(PREVIEW_LIMIT)
    .toArray()
);


// ======================================================
// Task 2: Top 20 artists
// track_count >= 3
// popularity > 60 (100 = 100%)
// ======================================================
print("\n=== Task 2: Consistently popular artists (top 20) ===");

printjson(
  db.tracks
    .aggregate([
      { $unwind: "$artists" },
      {
        $group: {
          _id: "$artists",
          track_count: { $sum: 1 },
          min_popularity: { $min: "$popularity" },
          avg_popularity: { $avg: "$popularity" }
        }
      },
      { $match: { track_count: { $gte: 3 }, min_popularity: { $gte: 60 } } },
      { $sort: { avg_popularity: -1, track_count: -1, _id: 1 } },
      { $limit: 20 },
      {
        $project: {
          _id: 0,
          artist: "$_id",
          track_count: 1,
          min_popularity: 1,
          avg_popularity: { $round: ["$avg_popularity", 1] }
        }
      }
    ])
    .toArray()
);


// ======================================================
// Task 3: Tracks with unusually high tempo for their genre
// outlier: tempo > genre mean + 2 * genre population std deviation
// ======================================================
print("\n=== Task 3: Tempo outliers per genre ===");

const outliers = db.tracks
  .aggregate([
    // Per-genre statistics, tracks are collected for the next stages
    {
      $group: {
        _id: "$track_genre",
        mean_tempo: { $avg: "$audio_features.tempo" },
        std_tempo: { $stdDevPop: "$audio_features.tempo" },
        tracks: {
          $push: {
            _id: "$_id",
            track_name: "$track_name",
            popularity: "$popularity",
            artists: "$artists",
            audio_features: { tempo: "$audio_features.tempo" }
          }
        }
      }
    },
    // Threshold is kept unrounded for the comparison
    {
      $addFields: {
        threshold: { $add: ["$mean_tempo", { $multiply: [2, "$std_tempo"] }] }
      }
    },
    {
      $project: {
        _id: 0,
        avg_tempo: { $round: ["$mean_tempo", 1] },
        genre: "$_id",
        outlier_threshold: { $round: ["$threshold", 1] },
        outlier_tracks: {
          $filter: {
            input: "$tracks",
            as: "t",
            cond: { $gt: ["$$t.audio_features.tempo", "$threshold"] }
          }
        }
      }
    },
    { $sort: { genre: 1 } }
  ])
  .toArray();

print("Genres: " + outliers.length);
print("Total outlier tracks: " + outliers.reduce((sum, g) => sum + g.outlier_tracks.length, 0));
printjson(outliers.slice(0, 3));


// ======================================================
// Task 4: Background tracks for work
// quiet, low speechiness, mostly instrumental, not explicit
// ======================================================
print("\n=== Task 4: Background tracks for work ===");

const backgroundFilter = {
  "audio_features.loudness": { $lt: -10 },
  "audio_features.speechiness": { $lt: 0.1 },
  "audio_features.instrumentalness": { $gt: 0.5 },
  explicit: false
};

print("Total: " + db.tracks.countDocuments(backgroundFilter));
printjson(
  db.tracks
    .find(backgroundFilter, {
      _id: 0,
      track_name: 1,
      artists: 1,
      track_genre: 1,
      explicit: 1,
      "audio_features.loudness": 1,
      "audio_features.speechiness": 1,
      "audio_features.instrumentalness": 1
    })
    .limit(PREVIEW_LIMIT)
    .toArray()
);