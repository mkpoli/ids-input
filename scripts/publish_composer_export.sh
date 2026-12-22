#!/usr/bin/env bash
# Publish a han-compose web export to the composer bucket ids-input serves from
# (`composer/src/index.js`). The export is copied exactly as `export-web` wrote it; its `.work/` folder
# and its own markers stay behind. Nothing here deploys the Worker: it serves whatever the bucket holds,
# so a new export is this script and nothing else.
#
#   scripts/publish_composer_export.sh ~/projects/Philology/exports/serif-8156f83 [--dry-run] [--full]
#
# A han-compose revision changes few files of an export, so a version is published as a delta where it
# can: only the files that differ from the newest full version of the same face and layout, with
# `.delta.json` naming that base and the files the base holds and this version does not. The Worker
# serves the rest from the base, so a version a delta names must stay in the bucket. `--full` copies
# every file, as does a version with no base or one where more than half the files differ.
#
# The version is the export's own (``.export` carries it`), so a folder cannot be published under a name
# that is not the one its manifest was built for.
set -euo pipefail
directory="$(cd "${1:?usage: scripts/publish_composer_export.sh EXPORT_DIR [--dry-run] [--full]}" && pwd -P)"
shift
dry_run='' full=1
for flag in "$@"; do
  case "$flag" in
    --dry-run) dry_run=--dry-run ;;
    --full) full=1 ;;
    --delta) full='' ;;
    *) echo "$flag is not a flag this script knows" >&2; exit 1 ;;
  esac
done
bucket="${COMPOSER_BUCKET:-ids-input-composer}"
# `export-web` writes `.complete` last: a folder without it is an export that was cut short.
[ -f "$directory/.complete" ] || { echo "$directory is not a finished export: no .complete" >&2; exit 1; }
[ -f "$directory/manifest.json" ] || { echo "$directory has no manifest.json" >&2; exit 1; }

version="$(jq -er '.version' "$directory/.export")"
[ "$(jq -er '.composer.commit' "$directory/manifest.json")" = "${version%%-*}" ] \
  || { echo "the manifest's commit is not the version's: $version" >&2; exit 1; }
[ "$(jq -er '.composer.dirty' "$directory/manifest.json")" = false ] \
  || { echo "$version was exported from a tree with uncommitted changes" >&2; exit 1; }
format="$(jq -er '.format' "$directory/manifest.json")"
[ "$format" = 7 ] || { echo "$version is format $format; the client reads 7" >&2; exit 1; }

# The shards the manifest counts are the shards on disk; a half-packed export passes `rclone` silently.
for kind in records hosts; do
  expected="$(jq -er ".files.$kind.files" "$directory/manifest.json")"
  folder="$([ "$kind" = records ] && echo g || echo p)"
  found="$(find "$directory/$folder" -type f | wc -l)"
  [ "$found" = "$expected" ] || { echo "$folder/ holds $found files, the manifest says $expected" >&2; exit 1; }
done

echo "publishing $version ($(jq -r '.format' "$directory/manifest.json") format, $(jq -r '.files.records.entries' "$directory/manifest.json") records)"

exclude=(--exclude '.work/**' --exclude '.export' --exclude '.complete')
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
(cd "$directory" && find . -type f ! -path './.work/*' ! -name .export ! -name .complete | sed 's|^\./||' | sort) >"$work/all"
total="$(wc -l <"$work/all")"

# `versions.json` lists what the bucket holds, newest first. The Worker serves it at /versions, and
# another site reads it to choose an export instead of hard-coding one.
# A file the bucket does not hold reads as nothing (`rclone cat` prints nothing, or exits 3 or 4 where
# the backend reports it missing); any other failure stops the publish, which would otherwise rewrite
# the list as this version alone or take a delta for a full version.
bucket_text() {
  rclone cat "r2:$bucket/$1" 2>/dev/null || {
    local status=$?
    [ "$status" = 3 ] || [ "$status" = 4 ] || { echo "reading r2:$bucket/$1 failed ($status)" >&2; exit 1; }
  }
}
current="$(bucket_text versions.json)"
[ -n "$current" ] || current='[]'

# The base: the newest other version of the same face and layout (the version less its commit), or the
# full version it was itself published over, so a delta is never more than one step from its files.
# A version is never its own base, and a `.delta.json` that cannot be read stops the publish.
base=''
if [ -z "$full" ]; then
  family="${version#*-}"
  while read -r candidate; do
    [ "$candidate" != "$version" ] && [ "${candidate#*-}" = "$family" ] || continue
    delta="$(bucket_text "$candidate/.delta.json")"
    if [ -n "$delta" ]; then resolved="$(jq -er '.base | strings' <<<"$delta")"; else resolved="$candidate"; fi
    [ "$resolved" != "$version" ] || continue
    base="$resolved"
    break
  done < <(jq -r '.[]' <<<"$current")
fi

if [ -n "$base" ]; then
  # Compared by size and MD5 against the base's listing; no file of the base is downloaded. `check`
  # exits 1 whenever the two differ, so its answer is trusted only when it places every local file.
  rclone check "$directory" "r2:$bucket/$base" "${exclude[@]}" --match "$work/match" --differ "$work/differ" \
    --missing-on-dst "$work/added" --missing-on-src "$work/removed" --error "$work/error" >/dev/null 2>&1 || true
  touch "$work/match" "$work/differ" "$work/added" "$work/removed" "$work/error"
  sort -u "$work/differ" "$work/added" "$work/error" >"$work/changed"
  placed="$(sort -u "$work/match" "$work/changed" | wc -l)"
  [ "$placed" = "$total" ] || { echo "comparing with $base placed $placed of $total files" >&2; exit 1; }
  changed="$(wc -l <"$work/changed")"
  if [ $((changed * 2)) -gt "$total" ]; then
    echo "$changed of $total files differ from $base: publishing every file"
    base=''
  else
    echo "a delta over $base: $changed of $total files differ, $(wc -l <"$work/removed") removed"
  fi
fi

if [ "$dry_run" = --dry-run ]; then
  [ -n "$base" ] || rclone copy "$directory" "r2:$bucket/$version" "${exclude[@]}" \
    --checksum --dry-run --stats-one-line 2>&1 | tail -2
  echo "dry run: nothing written"
  exit 0
fi

if [ -n "$base" ]; then
  # `.delta.json` goes last: until it is there, the version answers 404 for a file it does not hold
  # yet, kept for five minutes, where with it the base's old bytes would be kept for a year.
  rclone copy "$directory" "r2:$bucket/$version" --files-from "$work/changed" \
    --checksum --transfers 64 --checkers 64 --stats-one-line --stats 30s
  rclone check "$directory" "r2:$bucket/$version" --files-from "$work/changed" --size-only >/dev/null
  jq -n --arg base "$base" --rawfile removed "$work/removed" \
    '{ base: $base, removed: ($removed | split("\n") | map(select(. != ""))) }' \
    | rclone rcat "r2:$bucket/$version/.delta.json"
else
  # Compared by size and MD5: a file published before is left alone, where a comparison by time would
  # rewrite its time with a server-side copy, one billed write each.
  rclone copy "$directory" "r2:$bucket/$version" "${exclude[@]}" \
    --checksum --transfers 64 --checkers 64 --stats-one-line --stats 30s
  # A version published as a delta before is a full one now: its `.delta.json` goes, after the copy,
  # so no file is missing in between.
  rclone deletefile "r2:$bucket/$version/.delta.json" 2>/dev/null || true
  rclone check "$directory" "r2:$bucket/$version" "${exclude[@]}" --size-only >/dev/null
fi

updated="$(printf '%s' "$current" | jq -c --arg v "$version" '[ $v ] + (map(select(. != $v)))')"
printf '%s\n' "$updated" | rclone rcat "r2:$bucket/versions.json"
echo "published $version; versions.json now $(printf '%s' "$updated" | jq -r 'join(", ")')"
