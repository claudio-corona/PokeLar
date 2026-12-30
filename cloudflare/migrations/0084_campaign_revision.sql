-- A single-row D1 import bound numeric lifecycle revisions as REAL.
-- Keep the integer digits verbatim, including revisions above JS safe precision.
UPDATE campaigns SET revision=substr(revision,1,length(revision)-2)
WHERE revision GLOB '[0-9]*.0'
  AND substr(revision,1,length(revision)-2) NOT GLOB '*[^0-9]*';
