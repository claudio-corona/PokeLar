-- Archived records remain readable in the Master console only.
CREATE TABLE trainer_sheets (
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  trainer INTEGER NOT NULL,
  summary TEXT NOT NULL CHECK(json_valid(summary) AND CAST(summary->>'$.id' AS INTEGER) IS trainer),
  master_sheet TEXT NOT NULL CHECK(json_valid(master_sheet) AND master_sheet->>'$.trainerId' IS trainer),
  player_sheet TEXT CHECK(player_sheet IS NULL OR (json_valid(player_sheet) AND player_sheet->>'$.trainerId' IS trainer
    AND json_type(player_sheet,'$.linkedUsers') IS NULL AND json_type(player_sheet,'$.trainerStatus.masterNotes') IS NULL)),
  PRIMARY KEY(campaign,trainer)
);
