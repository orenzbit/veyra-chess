# Rollback

Version rollback: `await archive.rollback(versionId)`. It returns `{ ok: true, activeVersionId, previousVersionId, changed, revision }`
or `{ ok: false, code, message, activeVersionId }`; on failure the active version is unchanged. Newer versions stay.

Code rollback: nothing is wired or migrated, so reverting this PR's commit removes the feature.
