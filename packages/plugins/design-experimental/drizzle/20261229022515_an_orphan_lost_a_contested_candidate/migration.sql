UPDATE edges AS orphan
SET refused_why = 'contested'
WHERE orphan.state = 'orphan' AND orphan.refused_why = 'unjoined'
  AND EXISTS (
    SELECT 1
    FROM objects AS node
    JOIN ballots AS tried ON tried.left_key = node.key
    JOIN ballots AS winner ON winner.target_id = tried.target_id
      AND winner.revision = tried.revision AND winner.kind = tried.kind
      AND winner.candidate_key = tried.candidate_key AND winner.left_key <> tried.left_key
      AND winner.chosen = 1
    WHERE node.object_id = orphan.left_object
      AND tried.target_id = orphan.target_id AND tried.revision = orphan.revision AND tried.kind = orphan.kind
      AND tried.score = (
        SELECT max(score) FROM ballots
        WHERE target_id = tried.target_id AND revision = tried.revision
          AND kind = tried.kind AND left_key = tried.left_key
      )
  );
