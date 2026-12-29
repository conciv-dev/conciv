UPDATE edges AS orphan
SET refused_why = 'priced-out'
WHERE orphan.state = 'orphan' AND orphan.refused_why = 'unjoined' AND orphan.kind = 'fom-dom'
  AND EXISTS (
    SELECT 1
    FROM runs
    JOIN settings USING (settings_id)
    JOIN objects AS node ON node.object_id = orphan.left_object
    JOIN ballots AS best ON best.target_id = orphan.target_id AND best.revision = orphan.revision
      AND best.kind = orphan.kind AND best.left_key = node.key
    WHERE runs.run_id = orphan.revision AND runs.ballots_reclaimed IS NULL
      AND settings.strategy_structure = 'flat-assignment'
      AND settings.strategy_assignment IN ('jonker-volgenant', 'jonker-volgenant>minimum-weight-edge-cover')
      AND best.chosen = 0
      AND NOT EXISTS (
        SELECT 1 FROM ballots AS other
        WHERE other.target_id = best.target_id AND other.revision = best.revision AND other.kind = best.kind
          AND other.seq <> best.seq
          AND ((other.left_key = best.left_key AND other.score >= best.score)
            OR other.candidate_key = best.candidate_key)
      )
      AND NOT EXISTS (
        SELECT 1 FROM edges AS held
        JOIN objects AS partner ON partner.object_id = held.right_object
        WHERE held.target_id = best.target_id AND held.revision = best.revision AND held.kind = best.kind
          AND held.state IN ('matched', 'tentative') AND partner.key = best.candidate_key
      )
  );
